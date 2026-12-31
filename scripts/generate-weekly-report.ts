import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (query: string): Promise<string> => {
  return new Promise((resolve) => rl.question(query, resolve));
};

async function main() {
  console.log("\n=== Workout App Weekly Routine Report Generator ===");
  console.log("This script will query your Supabase database and write your weekly routines report to a markdown file.\n");

  // Try to load env variables from process.env
  let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  let supabaseKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY;

  if (!supabaseUrl) {
    supabaseUrl = await question("Enter your Supabase Project URL (e.g., https://xxxx.supabase.co): ");
  }
  if (!supabaseKey) {
    supabaseKey = await question("Enter your Supabase Key (Service Role Key recommended to bypass RLS, or Anon Key): ");
  }

  if (!supabaseUrl || !supabaseKey) {
    console.error("Error: Supabase URL and Key are required.");
    rl.close();
    process.exit(1);
  }

  const url = supabaseUrl.trim();
  const key = supabaseKey.trim();

  const supabase = createClient(url, key, {
    auth: {
      persistSession: false
    }
  });

  // Check if we need to log in (if using Anon Key and RLS is active, we might get empty results or need user session)
  const isServiceKey = key.startsWith("sb_secret_") || key.length > 150; // service role key is usually a longer JWT
  
  let useLogin = false;
  if (!isServiceKey) {
    const loginChoice = await question("Is this the Anon Key? If RLS is enabled, you need to sign in to see user routines. Log in with email/password? (y/n): ");
    if (loginChoice.toLowerCase().startsWith("y")) {
      useLogin = true;
    }
  }

  if (useLogin) {
    const email = await question("Enter user email: ");
    const password = await question("Enter user password: ");
    console.log("Signing in...");
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: password
    });

    if (authError) {
      console.error("Sign-in failed:", authError.message);
      rl.close();
      process.exit(1);
    }
    console.log("Successfully signed in as", authData.user?.email);
  }

  console.log("Fetching routines...");
  const { data: routines, error: routinesError } = await supabase
    .from("routines")
    .select(`
      id,
      name,
      days,
      routine_exercises (
        position,
        notes,
        rest_seconds,
        default_sets,
        default_reps,
        exercises (
          name,
          muscle_group,
          equipment_type
        )
      )
    `)
    .is("archived_at", null);

  if (routinesError) {
    console.error("Failed to fetch routines:", routinesError.message);
    rl.close();
    process.exit(1);
  }

  if (!routines || routines.length === 0) {
    console.log("No routines found in the database.");
    rl.close();
    process.exit(0);
  }

  console.log(`Found ${routines.length} routines. Generating report...`);

  const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  
  // Group by day of week
  type Routine = NonNullable<typeof routines>[number];
  const weeklySchedule: Record<string, Routine[]> = {
    "Sunday": [],
    "Monday": [],
    "Tuesday": [],
    "Wednesday": [],
    "Thursday": [],
    "Friday": [],
    "Saturday": [],
    "Unscheduled": []
  };

  for (const r of routines) {
    const days = (r.days as number[]) ?? [];
    if (days.length === 0) {
      weeklySchedule["Unscheduled"].push(r);
    } else {
      for (const d of days) {
        if (d >= 0 && d <= 6) {
          weeklySchedule[DAY_LABELS[d]].push(r);
        }
      }
    }
  }

  let markdown = `# Weekly Workout Routines Report\n\n`;
  markdown += `Generated on: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}\n\n`;
  
  markdown += `## Weekly Schedule Overview\n\n`;
  markdown += `| Day | Scheduled Routines |\n`;
  markdown += `| :--- | :--- |\n`;
  for (const day of DAY_LABELS) {
    const list = weeklySchedule[day];
    const names = list.map(r => `**${r.name}** (${r.routine_exercises?.length || 0} exercises)`).join(", ") || "*Rest Day*";
    markdown += `| ${day} | ${names} |\n`;
  }
  
  if (weeklySchedule["Unscheduled"].length > 0) {
    const unscheduledNames = weeklySchedule["Unscheduled"].map(r => `**${r.name}**`).join(", ");
    markdown += `| Unscheduled / General | ${unscheduledNames} |\n`;
  }
  
  markdown += `\n---\n\n## Detailed Routines Breakdowns\n\n`;

  // Sort routines by name for detail list
  const sortedRoutines = [...routines].sort((a, b) => a.name.localeCompare(b.name));

  for (const r of sortedRoutines) {
    const days = (r.days as number[]) ?? [];
    const scheduledDays = days.length > 0 
      ? days.map(d => DAY_LABELS[d]).join(", ") 
      : "Not scheduled";

    markdown += `### 🏋️ ${r.name}\n\n`;
    markdown += `- **Scheduled Days:** ${scheduledDays}\n`;
    markdown += `- **Total Exercises:** ${r.routine_exercises?.length || 0}\n\n`;

    if (r.routine_exercises && r.routine_exercises.length > 0) {
      markdown += `| # | Exercise | Target Sets/Reps | Muscle Group | Equipment | Notes |\n`;
      markdown += `| :--- | :--- | :--- | :--- | :--- | :--- |\n`;

      // Sort routine exercises by position
      const sortedExercises = [...r.routine_exercises].sort((a, b) => a.position - b.position);

      for (const re of sortedExercises) {
        const ex = Array.isArray(re.exercises) ? re.exercises[0] : re.exercises;
        const exName = ex?.name || "Unknown Exercise";
        const muscle = ex?.muscle_group || "N/A";
        const equip = ex?.equipment_type || "N/A";
        const targetSets = re.default_sets || 3;
        const targetReps = re.default_reps ? `${re.default_reps} reps` : "N/A";
        const target = `${targetSets} sets x ${targetReps}`;
        const note = re.notes || "-";

        markdown += `| ${re.position + 1} | **${exName}** | ${target} | ${muscle} | ${equip} | ${note} |\n`;
      }
    } else {
      markdown += `*No exercises added to this routine yet.*\n`;
    }
    markdown += `\n---\n\n`;
  }

  const outputPath = path.join(process.cwd(), "weekly_routines_report.md");
  fs.writeFileSync(outputPath, markdown, "utf-8");

  console.log(`\nSuccess! Weekly routines report has been generated and saved to:`);
  console.log(`./weekly_routines_report.md`);
  
  rl.close();
}

main().catch((err) => {
  console.error("An error occurred during execution:", err);
  rl.close();
  process.exit(1);
});
