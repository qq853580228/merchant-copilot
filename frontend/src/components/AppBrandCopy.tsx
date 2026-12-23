import { APP_NAME, APP_SUBTITLE, MERCHANT_ADVISOR } from '@/constants/app';

export const AppBrandCopy = () => {
  return (
    <div className="app-brand-copy">
      <div>
        <strong>{APP_NAME}</strong>
        <span>{APP_SUBTITLE}</span>
      </div>
      <small>{MERCHANT_ADVISOR}</small>
    </div>
  );
};
