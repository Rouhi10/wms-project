import { useMemo } from 'react';

// ===== تنظیمات =====
const COLUMNS = 12;          // تعداد کاشی در هر ردیف
const ROWS = 20;             // تعداد ردیف‌ها
const TILE_WIDTH = 80;       // پهنای کاشی
const TILE_HEIGHT = 36;      // ارتفاع کاشی
const COLUMN_GAP = 10;       // فاصله‌ی افقی کاشی‌های یک ردیف
const ROW_SPACING = 20;      // فاصله‌ی هر ردیف تا ردیف بعد
const LIT_RATIO = 0.3;      // سهم کاشی‌های چشمک‌زن (۰ تا ۱)
const MIN_DURATION = 4;      // کوتاه‌ترین چرخه‌ی روشن و خاموش (ثانیه)
const MAX_DURATION = 9;      // بلندترین چرخه (ثانیه)
const BASE_OPACITY = 0.09;   // پررنگی کاشی‌های ثابت
const LIT_OPACITY = 0.6;     // پررنگی کاشی‌های روشن
const BASE_COLOR = '#60a5fa';
const COLORS = ['#60a5fa', '#34d399', '#a78bfa'];

const STEP_X = TILE_WIDTH + COLUMN_GAP;
const VIEW_BOX = `0 0 ${(COLUMNS - 1) * STEP_X} ${(ROWS - 1) * ROW_SPACING}`;
const rand = (a, b) => a + Math.random() * (b - a);

// کاشی‌ها یک بار برای هر بازدید ساخته می‌شوند
function makeTiles() {
  const tiles = [];
  const w = TILE_WIDTH / 2;
  const h = TILE_HEIGHT / 2;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const x = c * STEP_X + (r % 2) * (STEP_X / 2);
      const y = r * ROW_SPACING;
      const duration = rand(MIN_DURATION, MAX_DURATION);
      tiles.push({
        points: `${x},${y - h} ${x + w},${y} ${x},${y + h} ${x - w},${y}`,
        lit: Math.random() < LIT_RATIO && {
          fill: COLORS[Math.floor(Math.random() * COLORS.length)],
          style: {
            animationDuration: `${duration}s`,
            animationDelay: `-${rand(0, duration)}s`,
          },
        },
      });
    }
  }
  return tiles;
}

export default function WarehouseBackground() {
  const tiles = useMemo(makeTiles, []);

  return (
    <div className="warehouse-bg" aria-hidden="true">
      <svg viewBox={VIEW_BOX} preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
        {tiles.map(({ points, lit }) => (
          <g key={points}>
            <polygon points={points} fill={BASE_COLOR} fillOpacity={BASE_OPACITY} />
            {lit && (
              <polygon className="warehouse-tile" points={points} fill={lit.fill} fillOpacity={LIT_OPACITY} style={lit.style} />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}