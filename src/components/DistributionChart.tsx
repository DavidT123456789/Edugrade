import React, { useState, useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Cell,
  LabelList,
} from "recharts";
import { Rubric, Assignment } from "../types";

interface DistributionChartProps {
  rubric: Rubric | null;
  assignments: Assignment[];
}

export const DistributionChart: React.FC<DistributionChartProps> = ({
  rubric,
  assignments,
}) => {
  const [activeBinIndex, setActiveBinIndex] = useState<number | null>(null);

  const distributionData = useMemo(() => {
    if (!rubric) return [];
    const bins = 5;
    const binSize = rubric.totalPoints / bins;
    
    // Calculate raw criteria sum to support flexible weight scaling
    const rawTotal = rubric.criteria.reduce((sum, c) => sum + (c.maxPoints || 0), 0) || rubric.totalPoints;
    const targetPoints = rubric.totalPoints;
    
    return Array(bins)
      .fill(0)
      .map((_, i) => {
        const min = i * binSize;
        const max = (i + 1) * binSize;
        return {
          range: `${Math.round(min)}-${Math.round(max)}`,
          count: assignments.filter(
            (a) => {
              if (!a.result) return false;
              let g = a.result.totalGrade;
              if (rawTotal > 0 && rawTotal !== targetPoints) {
                g = (g / rawTotal) * targetPoints;
              }
              return (
                g >= min &&
                (i === bins - 1 ? g <= max : g < max)
              );
            }
          ).length,
        };
      });
  }, [rubric, assignments]);

  return (
    <div className="lg:col-span-2 premium-card p-5 flex flex-col">
      <div className="flex justify-between items-center mb-4 min-h-[16px]">
        <div className="text-[10px] font-black text-stone-400 uppercase tracking-widest">
          Distribution des notes
        </div>
      </div>
      <div className="flex-1 w-full min-h-[140px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            margin={{ top: 15, right: 5, left: 10, bottom: 0 }}
            data={distributionData}
          >
            <XAxis
              dataKey="range"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#78716c", fontSize: 10, fontWeight: "600" }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={20}
              tick={{ fill: "#a8a29e", fontSize: 10 }}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {distributionData.map((entry, index) => (
                <Cell
                  key={`cell-${entry.range}`}
                  fill={activeBinIndex === index ? "#1c1917" : "#292524"}
                  onMouseEnter={() => setActiveBinIndex(index)}
                  onMouseLeave={() => setActiveBinIndex(null)}
                  className="transition-colors duration-100 ease-out cursor-pointer"
                />
              ))}
              <LabelList
                dataKey="count"
                content={(props: any) => {
                  const { x, y, width, value, index } = props;
                  
                  // Recharts LabelList only renders labels for bins with a non-zero value,
                  // so the index represents the index among non-zero items.
                  const nonZeroBins = distributionData.filter((d) => d.count > 0);
                  const currentBin = nonZeroBins[index];
                  
                  // Find the physical index in the original distributionData array
                  const realIndex = currentBin
                    ? distributionData.findIndex((d) => d.range === currentBin.range)
                    : -1;

                  const isHovered = activeBinIndex === realIndex;
                  if (!isHovered || value === 0) return null;
                  return (
                    <text
                      x={x + width / 2}
                      y={y - 6}
                      fill="#1c1917"
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight="750"
                      className="font-sans antialiased animate-[fadeIn_0.07s_ease-out]"
                    >
                      {value}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
