import { createSlice } from '@reduxjs/toolkit';

const blogSlice = createSlice({
  name: 'blog',
  initialState: {
    activeCategory: 'all',
    query: '',
    sort: 'newest',
  },
  reducers: {
    setCategory(state, action) {
      state.activeCategory = action.payload;
    },
    setQuery(state, action) {
      state.query = action.payload;
    },
    setSort(state, action) {
      state.sort = action.payload;
    },
    resetFilters(state) {
      state.activeCategory = 'all';
      state.query = '';
      state.sort = 'newest';
    },
  },
});

export const { setCategory, setQuery, setSort, resetFilters } = blogSlice.actions;
export default blogSlice.reducer;
