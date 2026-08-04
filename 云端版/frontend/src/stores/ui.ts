import { create } from 'zustand';

interface UIState {
  layout: 'grid' | 'list' | 'double';
  setLayout: (layout: 'grid' | 'list' | 'double') => void;
  activeTab: 'create' | 'recommend' | 'random';
  setActiveTab: (tab: 'create' | 'recommend' | 'random') => void;
  showPublicOnly: boolean;
  setShowPublicOnly: (show: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  layout: 'grid',
  setLayout: (layout) => set({ layout }),
  activeTab: 'recommend',
  setActiveTab: (activeTab) => set({ activeTab }),
  showPublicOnly: false,
  setShowPublicOnly: (showPublicOnly) => set({ showPublicOnly }),
}));
