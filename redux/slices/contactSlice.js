import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';

const emptyForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  company: '',
  service: '',
  budget: '',
  message: '',
  consent: false,
};

const initialErrors = {};

export const submitEnquiry = createAsyncThunk(
  'contact/submitEnquiry',
  async (payload, { rejectWithValue }) => {
    try {
      const { data } = await axios.post('/api/contact', payload, { withCredentials: true });
      if (data.ok === false) return rejectWithValue(data.error || 'We could not send your message. Please try again.');
      return data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.error || 'Network error — please check your connection, or email contact.beltuz@gmail.com directly.');
    }
  }
);

const contactSlice = createSlice({
  name: 'contact',
  initialState: {
    form: emptyForm,
    errors: initialErrors,
    status: 'idle', // idle | loading | succeeded | failed
    error: null,
    submittedName: '',
  },
  reducers: {
    updateField(state, action) {
      const { name, value } = action.payload;
      state.form[name] = value;
      if (state.errors[name]) delete state.errors[name];
      if (state.status === 'failed') {
        state.status = 'idle';
        state.error = null;
      }
    },
    setErrors(state, action) {
      state.errors = action.payload;
    },
    resetForm(state) {
      state.form = emptyForm;
      state.errors = initialErrors;
      state.status = 'idle';
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(submitEnquiry.pending, (state) => {
        state.status = 'loading';
        state.error = null;
        state.errors = {};
      })
      .addCase(submitEnquiry.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.submittedName = state.form.firstName;
        state.form = emptyForm;
      })
      .addCase(submitEnquiry.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Something went wrong.';
      });
  },
});

export const { updateField, setErrors, resetForm } = contactSlice.actions;
export default contactSlice.reducer;

export const contactInitialForm = emptyForm;
