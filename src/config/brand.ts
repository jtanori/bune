/** Brand identity and public contact details. */
export interface BrandConfig {
  name: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  socials: { label: string; url: string }[];
}

export const brandConfig: BrandConfig = {
  name: "Bune.mx",
  tagline: "Televisores y electrónica",
  email: "contacto@bune.mx",
  phone: "+526381281004",
  address: "México",
  socials: [],
};
