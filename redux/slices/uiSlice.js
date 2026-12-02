import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  mobileMenuOpen: false,
  servicesMenuOpen: false,
  reducedMotion: false,
  announcementDismissed: false,
  scrolled: false,
  cookieNoticeDismissed: false,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toggleMobileMenu(state) {
      state.mobileMenuOpen = !state.mobileMenuOpen;
      if (!state.mobileMenuOpen) state.servicesMenuOpen = false;
    },
    closeMobileMenu(state) {
      state.mobileMenuOpen = false;
      state.servicesMenuOpen = false;
    },
    openMobileMenu(state) {
      state.mobileMenuOpen = true;
    },
    toggleMobileServices(state) {
      state.servicesMenuOpen = !state.servicesMenuOpen;
    },
    setReducedMotion(state, action) {
      state.reducedMotion = action.payload;
    },
    dismissAnnouncement(state) {
      state.announcementDismissed = true;
    },
    setScrolled(state, action) {
      state.scrolled = action.payload;
    },
    dismissCookieNotice(state) {
      state.cookieNoticeDismissed = true;
    },
  },
});

export const {
  toggleMobileMenu,
  closeMobileMenu,
  openMobileMenu,
  toggleMobileServices,
  setReducedMotion,
  dismissAnnouncement,
  setScrolled,
  dismissCookieNotice,
} = uiSlice.actions;

export default uiSlice.reducer;
