import type en from './en';
import story from './story.ru';

const ru: Record<keyof typeof en, string> = {
  ...story,
  'mode.explore': 'Исследование',
};
export default ru;
