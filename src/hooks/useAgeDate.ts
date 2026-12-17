import { useTranslation } from 'react-i18next';
import { formatEntryDateByAge } from '../lib/formatDate';
import { useTodayKey } from './useTodayKey';

/**
 * A date by its age, as the left list writes it (`formatEntryDateByAge`): today
 * the time, yesterday its word, within the week the short weekday, older the
 * numeric date. Renders again at midnight, so "today" moves on by itself.
 */
export function useAgeDate(): (date: string | Date) => string {
  const { t } = useTranslation();
  useTodayKey();
  const yesterday = t('sidebar.yesterday');
  return (date) => formatEntryDateByAge(date, new Date(), yesterday);
}
