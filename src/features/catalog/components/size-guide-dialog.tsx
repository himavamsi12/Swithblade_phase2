"use client";

import { X } from "lucide-react";
import Image from "next/image";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import {
  CHEST_RANGE_IN,
  cmToIn,
  HEIGHT_RANGE_IN,
  inToCm,
  mannequinForHeight,
  matchSize,
  modelMeasurements,
  sizeChart,
  sizeForChest,
} from "../size-guide";
import { fitPreviewImages } from "../fit-preview-images";
import type { ProductSize } from "../types";

type SizeGuideDialogProps = {
  /** Photo of the model shown beside the guide. */
  modelImage: string | null;
  productName: string;
  sizes: ProductSize[];
  /** Called when the shopper picks the recommended size. */
  onSelectSize: (size: string) => void;
};

type Tab = "find" | "chart" | "measure";
const tabs: { id: Tab; label: string }[] = [
  { id: "find", label: "Find my size" },
  { id: "chart", label: "Size chart" },
  { id: "measure", label: "How to measure" },
];

type Unit = "in" | "cm";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const eyebrow =
  "text-body-4 tracking-[0.12em] text-muted uppercase md:text-body-3";
const input =
  "h-[46px] w-full border border-stroke bg-white px-4 text-body-1 text-black placeholder:text-dark-grey/50 focus:border-black focus:outline-none md:h-12 md:px-4 md:text-body-1";
const choice = (selected: boolean) =>
  cn(
    "border text-body-3 tracking-[0.12em] uppercase transition-colors md:text-body-2",
    selected
      ? "border-black bg-black text-white"
      : "border-stroke text-muted hover:border-dark-grey hover:text-black",
    focusRing,
  );
const primaryButton =
  "h-[43px] min-w-[122px] bg-primary px-6 text-body-3 tracking-[0.12em] text-white uppercase transition-opacity hover:opacity-90 disabled:bg-stroke disabled:text-muted disabled:hover:opacity-100 md:h-12 md:min-w-40 md:text-body-2";
const outlineButton =
  "h-[43px] min-w-[104px] border border-stroke bg-white px-6 text-body-3 tracking-[0.12em] text-black uppercase transition-colors hover:border-black md:h-12 md:min-w-32 md:text-body-2";

/** A typed number, or null if empty or not a number. */
const num = (value: string) => {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) ? n : null;
};

const within = (
  n: number | null,
  { min, max }: { min: number; max: number },
): n is number => n !== null && n >= min && n <= max;

/**
 * Size guide pop-up: a two-step size finder (height and chest, then the
 * result), the size chart and measuring
 * tips. Uses the native <dialog>, so focus trapping, Escape to close and an
 * inert page behind it come from the browser.
 */
export function SizeGuideDialog({
  modelImage,
  productName,
  sizes,
  onSelectSize,
}: SizeGuideDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [tab, setTab] = useState<Tab>("find");
  const [step, setStep] = useState<1 | 2>(1);
  // The client's chart is in inches and feet; cm is offered too.
  const [unit, setUnit] = useState<Unit>("in");
  const [feet, setFeet] = useState("");
  const [inches, setInches] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [chest, setChest] = useState("");

  // Everything below works in inches, as the chart does.
  const ft = num(feet);
  const cm = num(heightCm);
  const chestTyped = num(chest);
  const heightIn =
    unit === "in"
      ? ft === null
        ? null
        : ft * 12 + (num(inches) ?? 0)
      : cm === null
        ? null
        : cm / 2.54;
  const chestIn =
    unit === "in" || chestTyped === null ? chestTyped : chestTyped / 2.54;
  const heightValid = within(heightIn, HEIGHT_RANGE_IN);
  const chestValid = within(chestIn, CHEST_RANGE_IN);
  const bodyValid = heightValid && chestValid;

  // Updated live as the shopper types, so the fit preview follows along.
  const fit = chestValid ? sizeForChest(chestIn) : null;
  const mannequin = heightValid ? mannequinForHeight(heightIn) : null;
  const recommendation = step === 2 && bodyValid ? fit : null;
  const preview =
    fit && mannequin ? { size: fit.row.size, height: mannequin } : null;
  const previewImage = preview
    ? fitPreviewImages[preview.size][preview.height.key]
    : null;
  const previewAlt = preview
    ? `Size ${preview.size} on a ${preview.height.label} mannequin`
    : "";
  // The product's own spelling of the recommended size, if it comes in it.
  const recommended = recommendation
    ? matchSize(sizes, recommendation.row.size)
    : null;
  const recommendedAvailable = Boolean(recommended?.available);

  const open = () => dialogRef.current?.showModal();
  const close = () => dialogRef.current?.close();
  const restart = () => setStep(1);

  /** Switches units, carrying over what was typed. */
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    if (next === "cm") {
      if (heightIn !== null) setHeightCm(String(inToCm(heightIn)));
      if (chestIn !== null) setChest(String(inToCm(chestIn)));
    } else {
      if (heightIn !== null) {
        const total = Math.round(heightIn);
        setFeet(String(Math.floor(total / 12)));
        setInches(String(total % 12));
      }
      if (chestIn !== null) setChest(String(Math.round(chestIn * 2) / 2));
    }
    setUnit(next);
  };

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tabs.findIndex((t) => t.id === tab);
    const next =
      tabs[
        (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length
      ]!;
    setTab(next.id);
    document.getElementById(`${id}-tab-${next.id}`)?.focus();
  };

  const format = (value: number) => (unit === "cm" ? value : cmToIn(value));
  const range = ([a, b]: [number, number]) => `${format(a)}–${format(b)}`;
  const chestRange = ([a, b]: [number, number]) =>
    unit === "in" ? `${a}–${b}` : `${inToCm(a)}–${inToCm(b)}`;

  const unitToggle = (
    <div role="group" aria-label="Units" className="flex shrink-0">
      {(["in", "cm"] as const).map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={unit === u}
          onClick={() => changeUnit(u)}
          className={cn("h-8 w-12", choice(unit === u))}
        >
          {u}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className={cn(
          "text-body-4 font-semibold uppercase underline",
          focusRing,
        )}
      >
        Size guide
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="m-auto h-dvh max-h-none w-full max-w-none translate-y-0 bg-white p-0 text-black opacity-100 transition-[opacity,translate] duration-300 ease-out backdrop:bg-black/40 open:flex motion-reduce:transition-none md:h-[min(680px,calc(100dvh-48px))] md:w-[min(1000px,calc(100vw-48px))] starting:translate-y-4 starting:opacity-0"
      >
        <h2 id={`${id}-title`} className="sr-only">
          Size guide for {productName}
        </h2>

        {/* Model photo and measurements */}
        <aside className="hidden w-[32%] shrink-0 flex-col bg-card md:flex">
          <div className={cn("relative flex-1", previewImage && "bg-black")}>
            {previewImage ? (
              <Image
                key={`${preview!.size}-${preview!.height.key}`}
                src={previewImage}
                alt={previewAlt}
                fill
                sizes="320px"
                className="object-contain"
              />
            ) : (
              modelImage && (
                <Image
                  src={modelImage}
                  alt={`Model wearing size ${modelMeasurements.size}`}
                  fill
                  sizes="440px"
                  className="object-contain"
                />
              )
            )}
          </div>
          <div className="flex flex-col gap-3 border-t border-stroke px-5 py-5 md:px-7 md:py-7">
            {preview ? (
              <>
                <p className={eyebrow} aria-live="polite">
                  Your fit · Size {preview.size} · {preview.height.label}
                </p>
                <p className="text-body-3 text-muted">
                  Based on your chest and height.
                </p>
              </>
            ) : (
              <p className={eyebrow}>Model · Size {modelMeasurements.size}</p>
            )}
            {!preview && (
              <ul className="flex flex-wrap gap-1 md:gap-1.5">
                {[
                  ["H", modelMeasurements.height],
                  ["C", modelMeasurements.chest],
                  ["W", modelMeasurements.waist],
                  ["Hip", modelMeasurements.hip],
                ].map(([label, value]) => (
                  <li
                    key={label}
                    className="flex h-[25px] items-center gap-1 border border-stroke px-1.5 text-body-4 md:h-8 md:px-2.5 md:text-body-3"
                  >
                    <span className="tracking-[0.1em] text-muted uppercase">
                      {label}
                    </span>
                    <span>{value}cm</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Tabs */}
          <div className="flex items-center justify-between border-b border-stroke pr-4 pl-4 md:pr-10 md:pl-10">
            <div
              role="tablist"
              aria-label="Size guide"
              className="flex gap-4 overflow-x-auto md:gap-10"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  id={`${id}-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls={`${id}-panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={onTabKeyDown}
                  className={cn(
                    "-mb-px h-[58px] shrink-0 border-b-2 text-body-4 tracking-[0.06em] whitespace-nowrap uppercase md:h-[60px] md:text-body-2 md:tracking-[0.14em]",
                    tab === t.id
                      ? "border-black font-semibold text-black md:font-semibold"
                      : "border-transparent text-muted hover:text-black",
                    focusRing,
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close size guide"
              className={cn(
                "ml-4 shrink-0 text-muted hover:text-black",
                focusRing,
              )}
            >
              <X size={22} aria-hidden />
            </button>
          </div>

          {/* Find my size */}
          {tab === "find" && (
            <div
              id={`${id}-panel-find`}
              role="tabpanel"
              aria-labelledby={`${id}-tab-find`}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 overflow-y-auto px-5 pt-8 pb-6 md:px-10 md:pt-7">
                <p className={eyebrow}>
                  Step <span className="font-semibold text-black">{step}</span>{" "}
                  / 2
                </p>

                {step === 1 && (
                  <>
                    <div className="mt-6 flex items-start justify-between gap-4 md:mt-8">
                      <h3 className="text-h4 font-normal">
                        Tell us your height &amp; chest.
                      </h3>
                      {unitToggle}
                    </div>
                    <div className="mt-6 grid gap-5">
                      {unit === "in" ? (
                        <fieldset className="flex flex-col gap-3">
                          <legend className={cn(eyebrow, "mb-3")}>
                            Height
                          </legend>
                          <div className="grid grid-cols-2 gap-2 md:gap-4">
                            <UnitInput
                              label="Feet"
                              unit="ft"
                              min={4}
                              max={7}
                              placeholder="e.g. 5"
                              value={feet}
                              onChange={setFeet}
                            />
                            <UnitInput
                              label="Inches"
                              unit="in"
                              min={0}
                              max={11}
                              placeholder="e.g. 9"
                              value={inches}
                              onChange={setInches}
                            />
                          </div>
                        </fieldset>
                      ) : (
                        <label className="flex flex-col gap-3">
                          <span className={eyebrow}>Height (cm)</span>
                          <input
                            className={input}
                            inputMode="numeric"
                            type="number"
                            min={inToCm(HEIGHT_RANGE_IN.min)}
                            max={inToCm(HEIGHT_RANGE_IN.max)}
                            placeholder="e.g. 175"
                            value={heightCm}
                            onChange={(e) => setHeightCm(e.target.value)}
                            required
                          />
                        </label>
                      )}
                      <label className="flex flex-col gap-3">
                        <span className={eyebrow}>
                          Chest ({unit === "in" ? "inches" : "cm"})
                        </span>
                        <input
                          className={input}
                          inputMode="decimal"
                          type="number"
                          step={unit === "in" ? 0.5 : 1}
                          placeholder={unit === "in" ? "e.g. 40" : "e.g. 102"}
                          value={chest}
                          onChange={(e) => setChest(e.target.value)}
                          required
                        />
                        <span className="text-body-3 text-muted">
                          Around the fullest part of your chest, under the arms.
                        </span>
                      </label>
                    </div>
                  </>
                )}

                {step === 2 && recommendation && (
                  <div aria-live="polite">
                    <p className={cn(eyebrow, "mt-6 md:mt-7")}>Your result</p>
                    <h3 className="mt-2 text-h4 font-normal">
                      Your recommended size.
                    </h3>
                    <div className="mt-6 flex items-end gap-4">
                      <p
                        className="flex size-20 items-center justify-center border-2 border-black text-[32px] font-semibold md:size-24 md:text-[36px]"
                        aria-label={`Size ${recommendation.row.size}`}
                      >
                        {recommendation.row.size}
                      </p>
                      {previewImage && (
                        <Image
                          src={previewImage}
                          alt={previewAlt}
                          sizes="80px"
                          className="h-40 w-20 bg-black object-contain md:hidden"
                        />
                      )}
                    </div>
                    <p className="mt-5 text-body-2 text-muted md:mt-6 md:text-body-1">
                      {recommendation.fit === "below" &&
                        `Your chest is under ${sizeChart[0]!.chestIn[0]}″, so ${recommendation.row.size} is our closest size and may fit loose. `}
                      {recommendation.fit === "above" &&
                        `Your chest is over ${sizeChart.at(-1)!.chestIn[1]}″, so ${recommendation.row.size} is our closest size and may fit snug. `}
                      {recommendedAvailable
                        ? recommendation.fit === "within" &&
                          "There is a good chance that this size will fit you perfectly"
                        : recommended
                          ? `Size ${recommendation.row.size} is sold out in this style right now.`
                          : `This style doesn't come in size ${recommendation.row.size}.`}
                    </p>
                    <div className="mt-5 bg-card px-4 py-4 md:mt-6 md:px-5 md:py-4">
                      <p className="text-body-4 tracking-[0.12em] text-black uppercase md:text-body-3">
                        Note
                      </p>
                      <p className="mt-2 text-body-3 text-muted md:text-body-2">
                        Sizing may differ across fits and fabrics.
                        <br />
                        Refer to the size chart tab for exact garment
                        dimensions.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div
                className={cn(
                  "flex items-center gap-4 border-t border-stroke px-5 py-4 md:px-10",
                  step > 1 && "justify-between",
                )}
              >
                {step === 1 && (
                  <button
                    type="button"
                    disabled={!bodyValid}
                    onClick={() => setStep(2)}
                    className={cn(primaryButton, focusRing)}
                  >
                    Find my size
                  </button>
                )}
                {step === 2 && recommendation && (
                  <>
                    <button
                      type="button"
                      onClick={restart}
                      className={cn(outlineButton, focusRing)}
                    >
                      Start over
                    </button>
                    <button
                      type="button"
                      disabled={!recommendedAvailable}
                      onClick={() => {
                        if (recommended) onSelectSize(recommended.label);
                        close();
                      }}
                      className={cn(primaryButton, focusRing)}
                    >
                      Shop {recommendation.row.size}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Size chart */}
          {tab === "chart" && (
            <div
              id={`${id}-panel-chart`}
              role="tabpanel"
              aria-labelledby={`${id}-tab-chart`}
              className="flex-1 overflow-y-auto px-5 pt-8 pb-8 md:px-10"
            >
              <div className="flex items-center justify-between gap-4">
                <p className={eyebrow}>Body measurements</p>
                {unitToggle}
              </div>
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[480px] border-collapse text-left text-body-2 md:text-body-1">
                  <thead>
                    <tr className="border-b border-black">
                      {["Size", "Chest", "Waist", "Hip", "Length"].map((h) => (
                        <th
                          key={h}
                          scope="col"
                          className={cn(eyebrow, "py-3 pr-4 font-normal")}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sizeChart.map((row) => (
                      <tr key={row.size} className="border-b border-stroke">
                        <th
                          scope="row"
                          className="py-3 pr-4 font-semibold md:py-4"
                        >
                          {row.size}
                        </th>
                        <td className="py-3 pr-4">{chestRange(row.chestIn)}</td>
                        <td className="py-3 pr-4">{range(row.waist)}</td>
                        <td className="py-3 pr-4">{range(row.hip)}</td>
                        <td className="py-3 pr-4">{format(row.length)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-body-3 text-muted">
                Measurements in {unit === "cm" ? "centimetres" : "inches"}.
                Length is measured from the back of the neck to the hem.
              </p>
            </div>
          )}

          {/* How to measure */}
          {tab === "measure" && (
            <div
              id={`${id}-panel-measure`}
              role="tabpanel"
              aria-labelledby={`${id}-tab-measure`}
              className="flex-1 overflow-y-auto px-5 pt-8 pb-8 md:px-10"
            >
              <h3 className="text-h4 font-normal">
                Measure over light clothing.
              </h3>
              <p className="mt-2 text-body-2 text-muted">
                Keep the tape snug but not tight, and stand relaxed.
              </p>
              <ol className="mt-8 flex flex-col">
                {[
                  [
                    "Chest",
                    "Around the fullest part of your chest, under the arms and across the shoulder blades.",
                  ],
                  [
                    "Waist",
                    "Around your natural waistline, the narrowest part of your torso.",
                  ],
                  [
                    "Hip",
                    "Around the fullest part of your hips, with feet together.",
                  ],
                  [
                    "Height",
                    "Stand straight against a wall without shoes, from the floor to the top of your head.",
                  ],
                ].map(([title, text], i) => (
                  <li
                    key={title}
                    className="flex gap-5 border-t border-stroke py-5 last:border-b"
                  >
                    <span className="text-body-3 tracking-[0.12em] text-muted">
                      0{i + 1}
                    </span>
                    <span className="flex flex-col gap-1">
                      <span className="text-body-2 tracking-[0.1em] uppercase">
                        {title}
                      </span>
                      <span className="text-body-2 text-muted">{text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}

/** A number box with its unit ("ft", "in") shown inside on the right. */
function UnitInput({
  label,
  unit,
  min,
  max,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  min: number;
  max: number;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <input
        className={cn(input, "pr-12")}
        inputMode="numeric"
        type="number"
        min={min}
        max={max}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-body-2 text-muted"
      >
        {unit}
      </span>
    </label>
  );
}
