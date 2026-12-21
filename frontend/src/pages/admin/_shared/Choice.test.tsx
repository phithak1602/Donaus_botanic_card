import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Choice, { type ChoiceOption } from './Choice';

const OPTIONS: ChoiceOption<string>[] = [
  { value: 'a', label: 'แอปเปิล' },
  { value: 'b', label: 'กล้วย', group: 'ผลไม้' },
  { value: 'c', label: 'มะม่วง', group: 'ผลไม้' },
];

function Harness({
  onChange = () => undefined,
  disabled = false,
}: {
  onChange?: (v: string) => void;
  disabled?: boolean;
}) {
  const [v, setV] = useState('a');
  return (
    <Choice
      value={v}
      options={OPTIONS}
      label="ผลไม้ที่ชอบ"
      disabled={disabled}
      onChange={(x) => {
        setV(x);
        onChange(x);
      }}
    />
  );
}

afterEach(cleanup);

describe('Choice', () => {
  it('shows the chosen label and names itself with the label and the value', () => {
    render(<Harness />);
    const button = screen.getByRole('combobox', { name: 'ผลไม้ที่ชอบ: แอปเปิล' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens on click, picks an option and closes', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox'));
    expect(screen.getByRole('listbox', { name: 'ผลไม้ที่ชอบ' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'แอปเปิล' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('ผลไม้')).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'มะม่วง' }));
    expect(onChange).toHaveBeenCalledWith('c');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'ผลไม้ที่ชอบ: มะม่วง' })).toBeTruthy();
  });

  it('keeps a pick from pressing the button again through the field label around it', () => {
    render(
      <label>
        ผลไม้
        <Harness />
      </label>,
    );
    fireEvent.click(screen.getByRole('combobox'));
    expect(fireEvent.click(screen.getByRole('option', { name: 'มะม่วง' }))).toBe(false);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('works from the keyboard: arrows move, Enter picks, Escape closes without picking', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const button = screen.getByRole('combobox');
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(button.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'กล้วย' }).id);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.keyDown(button, { key: 'End' });
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('closes when the click lands outside', () => {
    render(
      <div>
        <Harness />
        <p>นอกเมนู</p>
      </div>,
    );
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.mouseDown(screen.getByText('นอกเมนู'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('skips an option that cannot be picked', () => {
    const onChange = vi.fn();
    render(
      <Choice
        value="a"
        onChange={onChange}
        label="จุด"
        options={[
          { value: 'a', label: 'ก' },
          { value: 'b', label: 'ข', disabled: true },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'ข' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeTruthy();
  });

  it('does not open while disabled', () => {
    render(<Harness disabled />);
    fireEvent.click(screen.getByRole('combobox'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
