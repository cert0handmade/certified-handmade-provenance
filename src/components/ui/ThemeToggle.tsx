import { Moon, Sun } from 'lucide-react';
import { useI18n } from '../../i18n/context';
import { useAppPreferences } from '../useAppPreferences';

interface ThemeToggleProps {
  compact?: boolean;
  testId?: string;
}

export function ThemeToggle({ compact = false, testId = 'theme-toggle-btn' }: ThemeToggleProps) {
  const { t } = useI18n();
  const { resolvedTheme, toggleTheme } = useAppPreferences();
  const isDark = resolvedTheme === 'dark';

  const label = isDark ? t.a11y.switchToLightMode : t.a11y.switchToDarkMode;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-testid={testId}
      className={`inline-flex items-center justify-center rounded-xl ga-btn-secondary shrink-0 cursor-pointer transition-colors min-h-[44px] min-w-[44px] ${
        compact ? 'h-11 w-11' : 'px-2.5'
      }`}
    >
      {isDark ? (
        <Sun
          className="h-4 w-4 text-[var(--ga-accent-sky)]"
          aria-hidden="true"
        />
      ) : (
        <Moon
          className="h-4 w-4 text-[var(--ga-accent)]"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
