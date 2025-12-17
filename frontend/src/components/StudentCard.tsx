import React from "react";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import type { Student } from "../types/student";

export function StudentCard({ student }: { student: Student }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: student.id,
  });

  // 성별에 따른 배경색 설정
  let bgColor = "white"; // 기본(미분류 등)
  if (student.gender === "M") bgColor = "#e3f2fd"; // 하늘색 (Light Blue)
  if (student.gender === "F") bgColor = "#fce4ec"; // 분홍색 (Pink)

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
    border: "1px solid #ddd",
    borderRadius: 8,
    padding: 8,
    marginBottom: 6, // 카드 간 간격 살짝 추가
    backgroundColor: bgColor, // 적용
    boxShadow: "0 1px 2px rgba(0,0,0,0.1)", // 살짝 입체감
  };

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes}>
      <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>
        {student.name} <span style={{ color: "#777", fontWeight: 400, fontSize: "0.8rem" }}>({student.id})</span>
      </div>
      <div style={{ fontSize: "0.8rem", color: "#555", marginTop: 2 }}>
        {/* 등급도 같이 보여주면 확인하기 좋음 */}
        <span style={{ marginRight: 6, fontWeight: "bold" }}>{student.grade}등급</span>
        {student.note}
      </div>
    </div>
  );
}
