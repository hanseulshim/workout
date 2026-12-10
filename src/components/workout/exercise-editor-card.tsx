"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ChevronDown, GripVertical, Link2, Link2Off, Trash2 } from "lucide-react";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface Props {
  id: string;
  name: string;
  gifUrl: string | null;
  supersetId: string | null;
  setsCount: number;
  completedCount?: number; // active mode only
  onRemove: () => void;
  onUnlinkSuperset?: () => void;
  children: React.ReactNode;        // set rows
  footer?: React.ReactNode;          // add-set / rest buttons
}

export function ExerciseEditorCard({
  id,
  name,
  gifUrl,
  supersetId,
  setsCount,
  completedCount,
  onRemove,
  onUnlinkSuperset,
  children,
  footer,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  const allDone = completedCount !== undefined && setsCount > 0 && completedCount === setsCount;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && "opacity-50 z-50")}
    >
      <Card className={cn(allDone && "border-primary/40 bg-primary/5 dark:bg-primary/10")}>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-1">
            {/* Drag handle */}
            <button
              {...attributes}
              {...listeners}
              className="touch-none cursor-grab active:cursor-grabbing flex h-9 w-7 items-center justify-center -ml-1 shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              tabIndex={-1}
              aria-label="Drag to reorder"
            >
              <GripVertical className="h-4 w-4" />
            </button>

            {/* Collapse toggle + name */}
            <button
              onClick={() => setCollapsed((v) => !v)}
              className="flex items-center gap-2 flex-1 min-w-0"
            >
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-muted-foreground shrink-0 transition-transform",
                  collapsed && "-rotate-90"
                )}
              />
              {gifUrl && (
                <div className="shrink-0 w-8 h-8 rounded overflow-hidden bg-muted">
                  <Image
                    src={gifUrl}
                    alt={name}
                    width={32}
                    height={32}
                    loading="lazy"
                    sizes="32px"
                    unoptimized
                    className="object-cover w-full h-full"
                  />
                </div>
              )}
              <CardTitle className="min-w-0 truncate text-base">{name}</CardTitle>
              {completedCount !== undefined && setsCount > 0 && (
                allDone ? (
                  <Badge className="text-xs shrink-0 bg-primary text-primary-foreground border-0">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Done
                  </Badge>
                ) : completedCount > 0 ? (
                  <Badge variant="secondary" className="text-xs shrink-0">
                    {completedCount}/{setsCount}
                  </Badge>
                ) : null
              )}
            </button>

            {/* Actions */}
            <div className="flex items-center gap-1 shrink-0">
              {supersetId && onUnlinkSuperset && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 sm:h-8 sm:w-8"
                  onClick={onUnlinkSuperset}
                  title="Remove from superset"
                  aria-label="Unlink superset"
                >
                  <Link2Off className="h-3.5 w-3.5 text-warning" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 sm:h-8 sm:w-8"
                onClick={onRemove}
                aria-label="Remove exercise"
              >
                <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </div>
          </div>
        </CardHeader>

        {!collapsed && (
          <CardContent className="space-y-2 pt-0">
            {children}
            {footer && <div className="pt-1">{footer}</div>}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

/** Button shown between adjacent exercise groups to link as superset */
export function SupersetLinkButton({
  onClick,
  extending = false,
}: {
  onClick: () => void;
  extending?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-center gap-1.5 py-3 text-xs text-muted-foreground hover:text-warning transition-colors"
    >
      <Link2 className="h-3.5 w-3.5" />
      {extending ? "Add to Superset" : "Link as Superset"}
    </button>
  );
}

// Theme chart palette (globals.css) so superset groups match the accent and
// don't reuse warning orange. Near-black text is >=4.5:1 on chart-2..5 in both themes.
const SUPERSET_COLORS = [
  { border: "border-chart-2", badge: "bg-chart-2 text-neutral-950" },
  { border: "border-chart-4", badge: "bg-chart-4 text-neutral-950" },
  { border: "border-chart-3", badge: "bg-chart-3 text-neutral-950" },
  { border: "border-chart-5", badge: "bg-chart-5 text-neutral-950" },
  { border: "border-primary", badge: "bg-primary text-primary-foreground" },
] as const;

/** Colored left-border wrapper for superset groups */
export function SupersetGroup({ children, colorIndex = 0 }: { children: React.ReactNode; colorIndex?: number }) {
  const color = SUPERSET_COLORS[colorIndex % SUPERSET_COLORS.length];
  return (
    <div className={`relative pl-3 border-l-2 ${color.border} space-y-2`}>
      <div className="flex items-center gap-1.5 mb-1">
        <Badge className={`text-xs ${color.badge}`}>Superset</Badge>
      </div>
      {children}
    </div>
  );
}
