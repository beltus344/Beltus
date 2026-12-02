import mongoose from 'mongoose';

const packageCatalogStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seededAt: { type: Date, required: true },
}, { collection: 'package_catalog_state' });

export const PackageCatalogState = mongoose.models.PackageCatalogState
  || mongoose.model('PackageCatalogState', packageCatalogStateSchema);
