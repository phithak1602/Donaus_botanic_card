import { describe, expect, it } from 'vitest';
import { latLngText, parseLatLng, readLatLng } from '../rules/latlng';

const HERE = { lat: 18.887038, lng: 98.861859 };

describe('coordinates pasted from Google Maps', () => {
  it('reads the number line Google Maps copies', () => {
    expect(parseLatLng('18.887038, 98.861859')).toEqual(HERE);
    expect(parseLatLng('18.887038,98.861859')).toEqual(HERE);
    expect(parseLatLng('  (18.887038, 98.861859) ')).toEqual(HERE);
    expect(parseLatLng('18.887038 98.861859')).toEqual(HERE);
    expect(parseLatLng('18.88, 98.86')).toEqual({ lat: 18.88, lng: 98.86 });
  });

  it('does not start in the middle of a longer number', () => {
    expect(parseLatLng('จุดที่ 5-18.887038, 98.861859')).toEqual(HERE);
    expect(readLatLng('1118.887038, 98.861859').problem).toBe('unreadable');
    expect(readLatLng('1.18.887038, 98.861859').problem).toBe('unreadable');
    expect(readLatLng('1118.887038 98.861859').problem).toBe('unreadable');
    expect(parseLatLng('พิกัด:18.887038 98.861859')).toEqual(HERE);
  });

  it('keeps six decimals', () => {
    expect(parseLatLng('18.88703812345, 98.86185998765')).toEqual({ lat: 18.887038, lng: 98.86186 });
    expect(latLngText(HERE)).toBe('18.887038, 98.861859');
  });

  it('reads degrees, minutes and seconds', () => {
    expect(parseLatLng(`18°53'13.3"N 98°51'42.7"E`)).toEqual({ lat: 18.887028, lng: 98.861861 });
    expect(parseLatLng('18°53′13.3″N, 98°51′42.7″E')).toEqual({ lat: 18.887028, lng: 98.861861 });
    expect(parseLatLng('18° 53’ 13.3” n 98° 51’ 42.7” e')).toEqual({ lat: 18.887028, lng: 98.861861 });
  });

  it('reads a Google Maps link, the pinned place before the middle of the screen', () => {
    expect(parseLatLng('https://www.google.com/maps/@18.887038,98.861859,17z')).toEqual(HERE);
    expect(parseLatLng('https://www.google.com/maps?q=18.887038,98.861859')).toEqual(HERE);
    expect(parseLatLng('https://www.google.com/maps/search/?api=1&query=18.887038%2C98.861859')).toEqual(HERE);
    expect(
      parseLatLng(
        'https://www.google.com/maps/place/QSBG/@18.9,98.9,17z/data=!3m1!4b1!4m5!8m2!3d18.887038!4d98.861859',
      ),
    ).toEqual(HERE);
  });

  it('refuses a swapped pair, one number, a place outside Thailand and plain text, and says which', () => {
    const problem = (t: string) => {
      expect(parseLatLng(t)).toBeNull();
      return readLatLng(t).problem;
    };
    expect(problem('98.861859, 18.887038')).toBe('swapped');
    expect(problem('18.887038')).toBe('single');
    expect(problem('18.887038,')).toBe('single');
    expect(problem('48.8584, 2.2945')).toBe('outside');
    expect(problem('-18.887038, 98.861859')).toBe('outside');
    expect(problem('118.887038, 98.861859')).toBe('outside');
    expect(problem(`18°53'13.3"S 98°51'42.7"E`)).toBe('outside');
    expect(problem('โรงเรือนกล้วยไม้')).toBe('unreadable');
    expect(problem('100% ถูกต้อง')).toBe('unreadable');
    expect(problem('https://maps.app.goo.gl/AbCdEf123')).toBe('short_link');
    expect(problem('   ')).toBe('empty');
  });
});
