/**
 * The id this browser is approved under. It must be random: an id derived from the
 * browser's properties can be recomputed by anyone with the same kind of device.
 */
export const getDeviceUUID = async (): Promise<string> => {
  const savedID = localStorage.getItem("orizon_device_uuid");
  if (savedID) return savedID;

  const id = crypto.randomUUID();
  localStorage.setItem("orizon_device_uuid", id);
  return id;
};
