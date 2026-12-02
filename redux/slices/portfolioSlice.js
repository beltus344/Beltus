import { createSlice } from '@reduxjs/toolkit';

const portfolioSlice = createSlice({
  name: 'portfolio',
  initialState: {
    activeFilter: 'all',
    view: 'grid',
  },
  reducers: {
    setFilter(state, action) {
      state.activeFilter = action.payload;
    },
    setView(state, action) {
      state.view = action.payload;
    },
  },
});

export const { setFilter, setView } = portfolioSlice.actions;
export default portfolioSlice.reducer;
