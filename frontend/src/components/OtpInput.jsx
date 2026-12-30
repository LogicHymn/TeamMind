import { useRef } from "react";

export function OtpInput({ value, onChange, disabled = false }) {
  const inputsRef = useRef([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  function focusIndex(index) {
    const clamped = Math.max(0, Math.min(5, index));
    inputsRef.current[clamped]?.focus();
  }

  function handleChange(index, e) {
    const cleaned = e.target.value.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    const next = [...digits];
    const chars = cleaned.slice(0, 6 - index).split("");
    chars.forEach((ch, offset) => {
      next[index + offset] = ch;
    });
    onChange(next.join(""));
    focusIndex(index + chars.length);
  }

  function handleKeyDown(index, e) {
    if (e.key === "Backspace") {
      if (!digits[index] && index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        onChange(next.join(""));
        focusIndex(index - 1);
        e.preventDefault();
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusIndex(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focusIndex(index + 1);
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusIndex(Math.min(pasted.length, 5));
  }

  return (
    <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputsRef.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          value={digit}
          onChange={(e) => handleChange(index, e)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onFocus={(e) => e.target.select()}
          className="h-12 w-full rounded-lg border border-line bg-surface-raised text-center font-mono text-[19px] font-semibold text-navy outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15 disabled:opacity-60 sm:h-13"
        />
      ))}
    </div>
  );
}
