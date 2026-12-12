import apiClient from '../api/client';

export const partiesApi = {
  getParties: (params = {}) => {
    const cleanParams = {};
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined && v !== false) {
        cleanParams[k] = v;
      }
    });
    return apiClient.get('/parties/', { params: cleanParams }).then((res) => res.data);
  },
  createParty: (data) => apiClient.post('/parties/', data).then((res) => res.data),
  updateParty: (id, data) => apiClient.patch(`/parties/${id}/`, data).then((res) => res.data),
  deleteParty: (id) => apiClient.delete(`/parties/${id}/`),
};
