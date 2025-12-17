import React from "react";
import { useDroppable } from "@dnd-kit/core";
import type { Student } from "../types/student";
import { StudentCard } from "./StudentCard";

export function Column({ id, title, students }: { id: string; title: string; students: Student[] }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  const maleCnt = students.filter((s) => s.gender === "M").length;
  const femaleCnt = students.filter((s) => s.gender === "F").length;
  const totalCnt = students.length;

  // 1. 기준값 설정 (여기서 숫자를 원하는 대로 고치세요)
  const LIMIT_TOTAL = 25; // 25명 "이상"이면 경고
  const LIMIT_MALE = 13;  // 13명 "초과"(14부터)면 경고 (사용자 수정 반영)
  const LIMIT_FEMALE = 11; // 10명 "초과"(11부터)면 경고 (또는 10명 이상이면 >= 10)

  // 2. 각각 위반 여부 체크
  const isTotalWarn = totalCnt >= LIMIT_TOTAL;
  const isMaleWarn = maleCnt > LIMIT_MALE;
  const isFemaleWarn = femaleCnt > LIMIT_FEMALE;
  
  // 하나라도 걸리면 박스 테두리 경고
  const isAnyWarn = isTotalWarn || isMaleWarn || isFemaleWarn;

  // 3. 등급별 통계
  const grades = ["A", "B", "C", "D"];
  const gradeCounts = grades.map((g) => ({
    grade: g,
    count: students.filter((s) => s.grade === g).length,
  }));

  return (
    <div
      ref={setNodeRef}
      style={{
        minWidth: 260,
        // 경고가 있으면 테두리 빨강
        border: isAnyWarn ? "2px solid crimson" : "1px solid #ccc",
        borderRadius: 8,
        padding: 12,
        backgroundColor: isOver ? "#eef6ff" : "#fafafa",
        display: "flex",
        flexDirection: "column",
        height: "fit-content",
      }}
    >
      <div style={{ marginBottom: 12 }}>
        {/* 반 제목 + 총원 */}
        <div style={{ fontWeight: 700, fontSize: "1.1rem", marginBottom: 4 }}>
          {title} 
          <span style={{ 
            fontSize: "0.9rem", 
            marginLeft: 6, 
            fontWeight: 400,
            // 총원 위반일 때만 빨간 글씨
            color: isTotalWarn ? "crimson" : "black",
            fontWeight: isTotalWarn ? "bold" : "normal"
          }}>
            ({totalCnt}명)
          </span>
        </div>
        
        {/* 성별 상세: 위반한 성별만 빨간색으로 표시됨 */}
        <div style={{ fontSize: "0.9rem", color: "#444", marginBottom: 4 }}>
          남 <strong style={{ color: isMaleWarn ? "crimson" : "inherit" }}>{maleCnt}</strong> / 
          여 <strong style={{ color: isFemaleWarn ? "crimson" : "inherit" }}>{femaleCnt}</strong>
        </div>

        {/* 등급 통계 */}
        <div style={{ fontSize: "0.85rem", color: "#666", background: "#eee", padding: "4px 8px", borderRadius: 4 }}>
          {gradeCounts.map((item) => (
            <span key={item.grade} style={{ marginRight: 8 }}>
              {item.grade}:{item.count}
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 60 }}>
        {students.map((s) => (
          <StudentCard key={s.id} student={s} />
        ))}
      </div>
    </div>
  );
}
