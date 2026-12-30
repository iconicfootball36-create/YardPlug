import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { WhySellShowcase } from './WhySellShowcase';

export const WhySellPage: React.FC = () => {
  const navigate = useNavigate();
  const { myStore, profile } = useMarketplace();

  return (
    <WhySellShowcase
      onBack={() => navigate(-1)}
      onStartSelling={() => {
        if (!profile) {
          navigate('/auth?redirect=/sell?apply=1');
          return;
        }
        navigate(myStore ? '/sell' : '/sell?apply=1');
      }}
      ctaLabel={myStore ? 'Open Seller Dashboard' : profile ? 'Start Selling' : 'Sign in to Start Selling'}
    />
  );
};
