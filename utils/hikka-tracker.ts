/** The tracker on a title's page, which shows its progress. */
const TRACKER =
  '#content-left-side > div > div:nth-of-type(2) > div:nth-of-type(2) > div:nth-of-type(2)';

/** The progress the user tracks on a manga's or novel's hikka.io page. */
export const hikkaTracker = {
  /** Chapters marked as read. */
  get progress(): number {
    const value = document.querySelector(`${TRACKER} span span`)?.firstChild
      ?.nodeValue;
    return (value && parseInt(value, 10)) || 0;
  },
};
