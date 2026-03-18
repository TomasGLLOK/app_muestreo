import React from 'react';
import { LanguageProvider } from './LanguageContext';

export default function LanguageWrapper({ children }) {
  return (
    <LanguageProvider>
      {children}
    </LanguageProvider>
  );
}