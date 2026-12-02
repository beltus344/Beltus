import { configureStore } from '@reduxjs/toolkit';
import uiReducer from './slices/uiSlice';
import navReducer from './slices/navSlice';
import contactReducer from './slices/contactSlice';
import newsletterReducer from './slices/newsletterSlice';
import blogReducer from './slices/blogSlice';
import portfolioReducer from './slices/portfolioSlice';

export const makeStore = () =>
  configureStore({
    reducer: {
      ui: uiReducer,
      nav: navReducer,
      contact: contactReducer,
      newsletter: newsletterReducer,
      blog: blogReducer,
      portfolio: portfolioReducer,
    },
    devTools: process.env.NODE_ENV !== 'production',
  });

export const store = makeStore();
