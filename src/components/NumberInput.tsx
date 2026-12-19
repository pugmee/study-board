import { useState } from 'react';

/**
 * 数字の入力欄。消してから打ち直せるように、入力中の文字はそのまま持っておく。
 * 空のときは onChange(null)。
 */
export function NumberInput({
  value,
  onChange,
  min = 1,
  className,
  placeholder,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  min?: number;
  className?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const parsed = text.trim() === '' ? null : Number(text);
  // 外から値が変わったら、表示も合わせる
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    if (parsed !== value) setText(value === null ? '' : String(value));
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      className={className}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9０-９]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
        setText(t);
        if (t === '') return onChange(null);
        const n = Number(t);
        if (n >= min) {
          setShown(n);
          onChange(n);
        }
      }}
    />
  );
}
