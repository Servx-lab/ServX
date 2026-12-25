import apiClient from '@/lib/apiClient';
import type { Incident, MaintenanceSwitch, TaskAssessment, TaskBody, TaskResult } from './types';

export async function getSwitches(): Promise<MaintenanceSwitch[]> {
  return (await apiClient.get('/repositories')).data.repositories;
}

export async function createSwitch(githubRepoId: string): Promise<void> {
  await apiClient.post('/repositories', { githubRepoId });
}

/** Sends the wanted state, not "the other one", so sending it twice is harmless. */
export async function setMaintenance(pin: string, isMaintenance: boolean): Promise<MaintenanceSwitch> {
  return (await apiClient.patch(`/repositories/${pin}/maintenance`, { isMaintenance }, { retryWhenAwake: true })).data.repository;
}

export async function removeSwitch(pin: string): Promise<void> {
  await apiClient.delete(`/repositories/${pin}`);
}

/** The most recent server-side incident. */
export async function getLatestIncident(deploymentId?: string | null): Promise<{ incident: Incident | null }> {
  return (await apiClient.get('/operations/incidents/latest', { params: { deploymentId: deploymentId || undefined } })).data;
}

/** What a task would do. Nothing changes. */
export async function assessTask(body: TaskBody): Promise<TaskAssessment> {
  return (await apiClient.post('/operations/tasks/assess', body, { retryWhenAwake: true })).data;
}

export async function executeTask(body: TaskBody): Promise<TaskResult> {
  const { message, download } = (await apiClient.post('/tasks/execute', body)).data;
  return { message, download: download && `${apiClient.defaults.baseURL}${download}` };
}
