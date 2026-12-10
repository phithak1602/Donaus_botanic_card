// /lab/design/:name — design-only states and shared components rendered alone, for visual tests
// (e.g. GamePause, GameTimeUp, StatusScreen, StyleGuide). Each entry is registered in designViews.tsx.
import { Link, useParams } from 'react-router';
import { DESIGN_VIEWS } from './designViews';

export default function LabDesign() {
  const { name } = useParams();
  if (name && DESIGN_VIEWS[name]) {
    const V = DESIGN_VIEWS[name];
    return <V />;
  }
  return (
    <div style={{ maxWidth: 700, margin: '0 auto', padding: 20, fontFamily: 'Sarabun, sans-serif' }}>
      <h1>Design views</h1>
      <ul>
        {Object.keys(DESIGN_VIEWS).map((k) => (
          <li key={k} style={{ height: 36 }}>
            <Link to={`/lab/design/${k}`}>{k}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
