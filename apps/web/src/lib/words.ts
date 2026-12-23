/** Turns a stored value such as RE_EXAM_REQUESTED into words for people: "Re exam requested". */
export const inWords = (value: string) => {
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
