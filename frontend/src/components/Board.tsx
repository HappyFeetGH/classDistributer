import React from "react";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import type { Student } from "../types/student";
import { Column } from "./Column";

export function Board(props: {
  classes: string[];
  unassignedId: string;
  studentsByContainer: Record<string, Student[]>;
  onMove: (studentId: string, containerId: string) => void;
}) {
  const { classes, unassignedId, studentsByContainer, onMove } = props;

  const onDragEnd = (e: DragEndEvent) => {
    const activeId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;

    // dnd-kit은 onDragEnd가 “이동을 자동으로 해주지 않아서” 여기서 직접 상태 업데이트가 필요함 [web:495]
    onMove(activeId, overId);
  };

  return (
    <DndContext collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <div style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 12 }}>
        {classes.map((c) => (
          <Column key={c} id={c} title={`${c}반`} students={studentsByContainer[c] ?? []} />
        ))}
        <Column id={unassignedId} title="미배정" students={studentsByContainer[unassignedId] ?? []} />
      </div>
    </DndContext>
  );
}
