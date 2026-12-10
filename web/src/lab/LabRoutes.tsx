// Game Lab (dev only — not in the production build unless VITE_ENABLE_LAB=true).
import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router';
import { GAME_IDS } from '@bcq/shared';
import { builtGames } from '@/games/registry';
import { PageFallback } from '@/app/PageFallback';
import { labStationFor } from './labData';

const LabGame = lazy(() => import('./LabGame'));
const LabCard = lazy(() => import('./LabCard'));
const LabDesign = lazy(() => import('./LabDesign'));

function LabIndex() {
  const built = new Set(builtGames());
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 20, fontFamily: 'Sarabun, sans-serif', color: '#1B3B2B' }}>
      <h1>Game Lab</h1>
      <p>
        {/* a full page load: the ?demo flag is read when the app starts (app/env.ts) */}
        <a href="/?demo=1" data-demo-enter="" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, padding: '0 16px', borderRadius: 12, border: '2px dashed #3A2E00', background: '#FFE066', color: '#3A2E00', fontWeight: 800, textDecoration: 'none' }}>
          เปิดโหมดเดโม (คลิกดูทุกหน้า ไม่ใช้ระบบจริง)
        </a>
      </p>
      <p>
        <Link to="/lab/card">การ์ดทุกระดับ (/lab/card)</Link> · <Link to="/lab/design">หน้าที่มีเฉพาะในดีไซน์ (/lab/design)</Link>
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th align="left">เกม</th>
            <th align="left">สถานี</th>
            <th align="left">easy / medium / hard</th>
          </tr>
        </thead>
        <tbody>
          {GAME_IDS.map((g) => {
            const st = labStationFor(g);
            return (
              <tr key={g} style={{ borderTop: '1px solid #ccc', height: 48 }}>
                <td>
                  {g} {built.has(g) ? '' : '(ยังไม่ทำ)'}
                </td>
                <td>{st.station ?? '◇'}</td>
                <td>
                  {(['easy', 'medium', 'hard'] as const).map((m) => (
                    <Link key={m} to={`/lab/${g}?mode=${m}`} style={{ marginRight: 12 }}>
                      {m}
                    </Link>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function LabRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route index element={<LabIndex />} />
        <Route path="card" element={<LabCard />} />
        <Route path="design" element={<LabDesign />} />
        <Route path="design/:name" element={<LabDesign />} />
        <Route path=":gameId" element={<LabGame />} />
      </Routes>
    </Suspense>
  );
}
