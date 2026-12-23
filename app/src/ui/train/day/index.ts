// Today's 30 minutes, for every training page: useTrainClock(part) counts its minutes, <DayLine /> shows how much of the
// day is done, <DayNext part="…" finished /> leads on at its end, useDay() is all of it (the Train page).
export { useMinutesLeft, useTrainClock } from './clock';
export { DayLine, DayNext } from './DayNext';
export { useDay, type Day } from './useDay';
export { isDayLink, partLink } from './words';
