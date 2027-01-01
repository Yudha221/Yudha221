const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
});

export function jakartaTime(timestamp) {
  if (!Number.isFinite(timestamp)) throw new TypeError('Timestamp tidak valid.');

  const time = formatter.format(timestamp);
  const [hour, minute] = time.split(':').map(Number);
  return {
    label: `${time} WIB`,
    hourAngle: hour * 30 + minute * 0.5,
    minuteAngle: minute * 6,
  };
}
