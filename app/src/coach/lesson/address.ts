/** The coach's lesson about one game: the game's own page, with the lesson in place of the review. */
export const lessonLink = (gameId: string): string => `/games/${encodeURIComponent(gameId)}?coach=lesson`;
/** `review`: an old link to the coach's step-by-step review, whose place the lesson took. */
export const isLesson = (params: URLSearchParams): boolean => ['lesson', 'review'].includes(params.get('coach') ?? '');
