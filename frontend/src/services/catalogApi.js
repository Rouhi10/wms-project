import apiClient from '../api/client';

export const catalogApi = {
  // Warehouses
  getWarehouses: (includeInactive = false) =>
    apiClient
      .get('/warehouses/', { params: includeInactive ? { include_inactive: true } : {} })
      .then((res) => res.data),
  createWarehouse: (data) => apiClient.post('/warehouses/', data).then((res) => res.data),
  updateWarehouse: (id, data) => apiClient.patch(`/warehouses/${id}/`, data).then((res) => res.data),
  deleteWarehouse: (id) => apiClient.delete(`/warehouses/${id}/`),

  // Shelves
  getShelves: (warehouseId = null) =>
    apiClient
      .get('/shelves/', { params: warehouseId ? { warehouse: warehouseId } : {} })
      .then((res) => res.data),
  createShelf: (data) => apiClient.post('/shelves/', data).then((res) => res.data),
  updateShelf: (id, data) => apiClient.patch(`/shelves/${id}/`, data).then((res) => res.data),
  deleteShelf: (id) => apiClient.delete(`/shelves/${id}/`),

  // Categories
  getCategories: () => apiClient.get('/categories/').then((res) => res.data),
  createCategory: (data) => apiClient.post('/categories/', data).then((res) => res.data),
  updateCategory: (id, data) => apiClient.patch(`/categories/${id}/`, data).then((res) => res.data),

  // Products
  getProducts: (params = {}) => {
    const cleanParams = {};
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined && v !== false) {
        cleanParams[k] = v;
      }
    });
    return apiClient.get('/products/', { params: cleanParams }).then((res) => res.data);
  },
  createProduct: (data) => apiClient.post('/products/', data).then((res) => res.data),
  updateProduct: (id, data) => apiClient.patch(`/products/${id}/`, data).then((res) => res.data),
  deleteProduct: (id) => apiClient.delete(`/products/${id}/`),
};
