import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  activeSection: '/',
  servicesDropdownOpen: false,
  lastVisitedService: null,
};

const navSlice = createSlice({
  name: 'nav',
  initialState,
  reducers: {
    setActiveSection(state, action) {
      state.activeSection = action.payload;
    },
    setServicesDropdown(state, action) {
      state.servicesDropdownOpen = action.payload;
    },
    openServicesDropdown(state) {
      state.servicesDropdownOpen = true;
    },
    closeServicesDropdown(state) {
      state.servicesDropdownOpen = false;
    },
    setLastVisitedService(state, action) {
      state.lastVisitedService = action.payload;
    },
  },
});

export const {
  setActiveSection,
  setServicesDropdown,
  openServicesDropdown,
  closeServicesDropdown,
  setLastVisitedService,
} = navSlice.actions;

export default navSlice.reducer;
