import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { TripCalendar } from './components/TripCalendar.jsx';

function Host({ onChange = () => {}, first = {}, ...props }) {
  const [dates, setDates] = useState({ start: '', end: '', ...first });
  return <TripCalendar {...dates} {...props} onChange={(d) => { setDates(d); onChange(d); }} />;
}
const day = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

describe('TripCalendar', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 3, 10, 9)); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('takes a first and a last day', () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    fireEvent.click(day('Monday 12 April 2027'));
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-04-12', end: '' });
    expect(screen.getByText(/now choose the last day/)).toBeTruthy();
    fireEvent.click(day('Thursday 15 April 2027'));
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-04-12', end: '2027-04-15' });
    expect(screen.getByText(/4 days/)).toBeTruthy();
    // A third press begins again.
    fireEvent.click(day('Tuesday 20 April 2027'));
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-04-20', end: '' });
  });

  it('fills in the last day when the length is known, across a month end', () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} length={7} />);
    fireEvent.click(day('Wednesday 28 April 2027'));
    expect(onChange).toHaveBeenLastCalledWith({ start: '2027-04-28', end: '2027-05-04' });
  });

  it('never offers a day that has gone', () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    const gone = day('Friday 9 April 2027');
    expect(gone.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(gone);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Previous month' }).disabled).toBe(true);
  });

  it('marks the best months and says when a date falls outside them', () => {
    render(<Host best={[4, 5, 6, 7, 8]} place="Fairy Meadows" note="Mid-May to September" />);
    const line = screen.getByRole('group', { name: 'Choose a month' });
    expect(within(line).getAllByRole('button')).toHaveLength(12);
    expect(within(line).getAllByRole('button', { name: /best month/ })).toHaveLength(5);
    fireEvent.click(day('Monday 12 April 2027'));
    expect(screen.getByText('Outside the best months for Fairy Meadows.')).toBeTruthy();
    fireEvent.click(within(line).getByRole('button', { name: 'June 2027, best month' }));
    // The first press here ends the April trip; the next two begin and end a day trip.
    for (let i = 0; i < 3; i += 1) fireEvent.click(day('Tuesday 1 June 2027'));
    expect(screen.getByText('In season for Fairy Meadows.')).toBeTruthy();
    expect(screen.getByText(/· 1 day/)).toBeTruthy();
  });

  it('is driven by the keyboard, turning the page at a month’s end', () => {
    render(<Host first={{ start: '2027-04-28', end: '2027-04-29' }} />);
    const at = day('Wednesday 28 April 2027');
    expect(at.tabIndex).toBe(0);
    at.focus();
    fireEvent.keyDown(at, { key: 'ArrowDown' });
    expect(document.activeElement.getAttribute('data-day')).toBe('2027-05-05');
    fireEvent.keyDown(document.activeElement, { key: 'PageUp' });
    expect(document.activeElement.getAttribute('data-day')).toBe('2027-04-10'); // 5 April has gone: today instead
    fireEvent.keyDown(document.activeElement, { key: 'Home' });
    expect(document.activeElement.getAttribute('data-day')).toBe('2027-04-10');
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(document.activeElement.getAttribute('data-day')).toBe('2027-04-11');
  });

  it('follows a date typed into the boxes, and draws a planned trip from its start alone', () => {
    const { rerender } = render(<TripCalendar start="" length={3} onChange={() => {}} />);
    rerender(<TripCalendar start="2027-08-14" length={3} onChange={() => {}} />);
    expect(day('Saturday 14 August 2027, trip starts')).toBeTruthy();
    expect(day('Monday 16 August 2027, trip ends')).toBeTruthy();
    rerender(<TripCalendar start="not a date" length={3} onChange={() => {}} />);
    expect(screen.getByText('Choose the first day')).toBeTruthy();
  });
});
