import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';

export const subscribeNewsletter = createAsyncThunk(
  'newsletter/subscribe',
  async (email, { rejectWithValue }) => {
    try {
      const { data } = await axios.post('/api/newsletter', { email }, { withCredentials: true });
      if (data.ok === false) return rejectWithValue(data.error || 'Subscription failed. Please try again.');
      return data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.error || 'Network error. Please try again.');
    }
  }
);

const newsletterSlice = createSlice({
  name: 'newsletter',
  initialState: { email: '', status: 'idle', error: null, message: null },
  reducers: {
    setEmail(state, action) {
      state.email = action.payload;
      if (state.status === 'failed') {
        state.status = 'idle';
        state.error = null;
      }
    },
    resetNewsletter(state) {
      state.email = '';
      state.status = 'idle';
      state.error = null;
      state.message = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(subscribeNewsletter.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(subscribeNewsletter.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.message = action.payload?.message || 'You are subscribed. Thank you!';
        state.email = '';
      })
      .addCase(subscribeNewsletter.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Subscription failed.';
      });
  },
});

export const { setEmail, resetNewsletter } = newsletterSlice.actions;
export default newsletterSlice.reducer;
