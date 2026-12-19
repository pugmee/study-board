import { useState } from 'react';

import { fmtMinutes } from '../date';
import { RESULTS } from '../logic';
import type { Piece, PieceStatus } from '../types';
import { MinutesSelect } from './MinutesSelect';

/**
 * 付箋1枚のふりかえり。4つから選ぶ。
 * 時間がかかった → かかった時間、まだ途中 → あとどのくらいかかるか、も聞く。
 * remainingBefore：この付箋をやる前の、宿題全体の残り（「あと◯分」の目安に使う）
 */
export function Review({
  piece,
  remainingBefore,
  onSave,
  onCancel,
}: {
  piece: Piece;
  remainingBefore: number;
  onSave: (p: Piece) => void;
  onCancel?: () => void;
}) {
  const [choice, setChoice] = useState<PieceStatus | null>(
    piece.status === 'slow' || piece.status === 'partial' ? piece.status : null,
  );
  const [actual, setActual] = useState(piece.actual ?? roundUp(piece.minutes + 15));
  const [left, setLeft] = useState(piece.left ?? roundUp(Math.max(15, remainingBefore - piece.minutes)));

  const save = (status: PieceStatus) => {
    const base: Piece = { ...piece, status, actual: undefined, left: undefined };
    if (status === 'slow') onSave({ ...base, actual });
    else if (status === 'partial') onSave({ ...base, left });
    else onSave(base);
  };

  return (
    <div className="review">
      <div className="review-buttons">
        {RESULTS.map((r) => (
          <button
            key={r.status}
            className={`review-btn ${r.status} ${choice === r.status || (!choice && piece.status === r.status) ? 'on' : ''}`}
            onClick={() => {
              if (r.status === 'slow' || r.status === 'partial') setChoice(r.status);
              else save(r.status);
            }}>
            <span className="review-icon">{r.icon}</span>
            {r.label}
          </button>
        ))}
      </div>
      {choice === 'slow' && (
        <div className="review-detail">
          <span>かかった時間は？</span>
          <MinutesSelect value={actual} onChange={setActual} />
          <button className="btn" onClick={() => save('slow')}>
            決定
          </button>
        </div>
      )}
      {choice === 'partial' && (
        <div className="review-detail">
          <span>この宿題は、あとどのくらいかかりそう？</span>
          <MinutesSelect value={left} onChange={setLeft} />
          <button className="btn" onClick={() => save('partial')}>
            決定
          </button>
          <span className="muted small">（予定では残り {fmtMinutes(Math.max(0, remainingBefore - piece.minutes))}）</span>
        </div>
      )}
      {onCancel && (
        <button className="link left" onClick={onCancel}>
          やめる
        </button>
      )}
    </div>
  );
}

const roundUp = (m: number) => Math.ceil(m / 5) * 5;

/** ふりかえりの結果の表示（◎ 時間内にできた など） */
export function ResultBadge({ piece }: { piece: Piece }) {
  const r = RESULTS.find((x) => x.status === piece.status);
  if (!r) return null;
  return (
    <span className={`result ${piece.status}`}>
      {r.icon} {r.label}
      {piece.status === 'slow' && piece.actual !== undefined && `（${fmtMinutes(piece.actual)}）`}
      {piece.status === 'partial' && piece.left !== undefined && `（あと${fmtMinutes(piece.left)}）`}
    </span>
  );
}
