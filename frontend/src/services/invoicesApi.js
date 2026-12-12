import apiClient from '../api/client';

export const invoicesApi = {
  getInvoices: (params = {}) => {
    const cleanParams = {};
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined) {
        cleanParams[k] = v;
      }
    });
    return apiClient.get('/invoices/', { params: cleanParams }).then((res) => res.data);
  },
  getInvoice: (id) => apiClient.get(`/invoices/${id}/`).then((res) => res.data),
  createInvoice: (data) => apiClient.post('/invoices/', data).then((res) => res.data),
  updateInvoice: (id, data) => apiClient.put(`/invoices/${id}/`, data).then((res) => res.data),
  deleteInvoice: (id) => apiClient.delete(`/invoices/${id}/`),
  finalizeInvoice: (id) => apiClient.post(`/invoices/${id}/finalize/`).then((res) => res.data),
};
