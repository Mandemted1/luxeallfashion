"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Brand } from "@/lib/brands";
import { COLOR_OPTIONS, defaultSizeGroup, isSizeless, nearestColorName, SIZE_GROUPS, sizeGroupsFor, type SizeGroup } from "@/lib/variant-options";

const chip = (on: boolean) =>
  `inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm ${on ? "border-black bg-black text-white" : "border-black/15 bg-white text-black hover:border-black/50"}`;

export function ColorPicker({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (name: string, hex: string) => void;
}) {
  const [shade, setShade] = useState("");
  const shadeName = shade ? nearestColorName(shade) : "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {COLOR_OPTIONS.map(([name, hex]) => (
          <button key={name} type="button" aria-pressed={selected.includes(name)} onClick={() => onToggle(name, hex)} className={chip(selected.includes(name))}>
            <span className="h-4 w-4 shrink-0 rounded-full border border-black/20" style={{ backgroundColor: hex }} />
            {name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="color" value={shade || "#151515"} onChange={(event) => setShade(event.target.value)} aria-label="Pick a shade" className="h-11 w-14 rounded-lg border border-black/15 bg-white p-1" />
          Pick the exact shade
        </label>
        {shade && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              // Replaces the shade if that colour is already chosen.
              if (selected.includes(shadeName)) onToggle(shadeName, shade);
              onToggle(shadeName, shade);
              setShade("");
            }}
          >
            <span className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: shade }} />
            Use as {shadeName}
          </Button>
        )}
      </div>
    </div>
  );
}

export function SizePicker({
  brand,
  categoryName,
  selected,
  onToggle,
}: {
  brand: Brand;
  categoryName: string;
  selected: string[];
  onToggle: (size: string) => void;
}) {
  const [picked, setPicked] = useState<SizeGroup | null>(null);
  const [other, setOther] = useState("");
  const [showAnyway, setShowAnyway] = useState(false);
  const groups = sizeGroupsFor(brand);
  const group = picked && groups.includes(picked) ? picked : defaultSizeGroup(brand, categoryName);
  // Typed sizes stay visible so they can be untapped again.
  const extras = selected.filter((size) => !SIZE_GROUPS[group].includes(size));

  function addOther() {
    const size = other.trim();
    if (size && !selected.includes(size)) onToggle(size);
    setOther("");
  }

  if (isSizeless(categoryName) && !selected.length && !showAnyway) {
    return (
      <p className="text-sm text-black/60">
        No size needed.{" "}
        <button type="button" onClick={() => setShowAnyway(true)} className="min-h-11 underline">
          Add sizes anyway
        </button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-4 text-xs">
        {groups.map((name) => (
          <button key={name} type="button" onClick={() => setPicked(name)} className={`min-h-8 border-b-2 ${name === group ? "border-black text-black" : "border-transparent text-black/50"}`}>
            {name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {[...SIZE_GROUPS[group], ...extras].map((size) => (
          <button key={size} type="button" aria-pressed={selected.includes(size)} onClick={() => onToggle(size)} className={chip(selected.includes(size))}>
            {size}
          </button>
        ))}
        <Input
          value={other}
          onChange={(event) => setOther(event.target.value)}
          onBlur={addOther}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            addOther();
          }}
          placeholder="Other size"
          aria-label="Other size"
          className="h-11 w-28"
        />
      </div>
    </div>
  );
}
