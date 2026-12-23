// How many rows of a list on the Progress page stand there before its "Show all" button. A button that hides one single
// row takes as much room as the row itself, so then the list is shown whole.
export const firstRows = (total: number, few: number): number => (total <= few + 1 ? total : few);
