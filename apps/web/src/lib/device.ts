/** Whether the main way to point is a finger, as on phones and tablets. */
export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;
