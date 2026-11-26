// Import React for functional component typing
import React from 'react';

// Optional className override for crest dimensions across header, login, and printable views
interface GslLogoProps {
  className?: string;
}

// Display the Greensprings School crest asset stored in public/gsl-logo.png
export const GslLogo: React.FC<GslLogoProps> = ({ className = 'h-10 w-10' }) => (
  <img
    src="/gsl-logo.png"
    alt="Greensprings School Crest"
    className={`object-contain ${className}`}
  />
);
