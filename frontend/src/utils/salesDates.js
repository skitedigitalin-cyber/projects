export const indiaTime = { timeZone: 'Asia/Kolkata' };
const dayFormat = new Intl.DateTimeFormat('en-CA', { ...indiaTime, dateStyle: 'short' });

export function indiaDay(value) {
    const date = new Date(value);
    return value && Number.isFinite(+date) ? dayFormat.format(date) : '';
}
