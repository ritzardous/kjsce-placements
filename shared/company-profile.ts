import { z } from 'zod';

// Trusted catalog context, separate from batch placement announcements and metrics.
export const companyProfileSchema=z.object({
  roles:z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  ctcMinLpa:z.number().nonnegative().max(10000).optional(),
  ctcMaxLpa:z.number().nonnegative().max(10000).optional(),
  ctcEstimated:z.boolean().optional(),
  currency:z.literal('INR').optional(),period:z.literal('year').optional(),source:z.literal('maintainer'),
  logoPath:z.string().regex(/^\/company-logos\/[a-z0-9-]+\.(png|jpg|webp|svg|ico)$/),
  website:z.url().refine(value=>/^https:\/\//i.test(value),'Use an HTTPS company website.'),
}).strict().refine(value => {
  const {ctcMinLpa,ctcMaxLpa,ctcEstimated,currency,period}=value;
  if(ctcMinLpa===undefined && ctcMaxLpa===undefined)
    return currency===undefined && period===undefined && ctcEstimated===undefined;
  return ctcMinLpa!==undefined && ctcMaxLpa!==undefined && ctcMinLpa<=ctcMaxLpa &&
    currency==='INR' && period==='year';
},'CTC requires an ordered range in INR per year.');
export type CompanyProfile=z.infer<typeof companyProfileSchema>;
export function readCompanyProfile(value:unknown):CompanyProfile|undefined {
  const parsed=companyProfileSchema.safeParse(value);
  return parsed.success?parsed.data:undefined;
}
export function companyProfileCtc(profile:CompanyProfile) {
  if(profile.ctcMinLpa===undefined || profile.ctcMaxLpa===undefined)return undefined;
  const min=profile.ctcMinLpa.toLocaleString('en-IN',{maximumFractionDigits:2});
  const max=profile.ctcMaxLpa.toLocaleString('en-IN',{maximumFractionDigits:2});
  return `${profile.ctcEstimated?'Estimated ':''}₹${min}${min===max?'':'–'+max} LPA`;
}
