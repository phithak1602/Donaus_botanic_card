import type { CSSProperties, ReactNode } from 'react';
import { C } from '../ui';
import { Panel, h2Style, panelStyle } from './Panel';

export const cardStyle: CSSProperties = panelStyle;
export { h2Style };

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tone?: 'default' | 'alert';
  id?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function Card({ title, subtitle, actions, tone = 'default', id, style, children }: CardProps) {
  return (
    <Panel
      id={id}
      title={title}
      note={subtitle}
      actions={actions}
      style={tone === 'alert' ? { background: C.dangerBg, ...style } : style}
    >
      {children}
    </Panel>
  );
}
