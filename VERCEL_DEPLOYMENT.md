# Vercel Deployment Guide

## Prerequisites
- Vercel account (https://vercel.com)
- GitHub repository connected to this project

## Deployment Steps

### 1. Push to GitHub
Make sure your code is pushed to a GitHub repository.

### 2. Import Project to Vercel
1. Go to https://vercel.com/new
2. Import your GitHub repository
3. Vercel will auto-detect Vite framework settings

### 3. Configure Environment Variables
Add these environment variables in Vercel dashboard (Project Settings → Environment Variables):

```
VITE_SUPABASE_URL=https://mwdtotrdypexuqvnfdka.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im13ZHRvdHJkeXBleHVxdm5mZGthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTI2MzY0NDEsImV4cCI6MjA2ODIxMjQ0MX0.tBHN_IqPWPWoi-kHS55fTYdTULbh6twj0sZXdv4KKe4
VITE_SUPABASE_PROJECT_ID=mwdtotrdypexuqvnfdka
```

**Important:** Add these to all environments (Production, Preview, Development)

### 4. Deploy
Click "Deploy" - Vercel will automatically build and deploy your project.

### 5. Update Supabase URLs (Important!)
After deployment, add your Vercel domain to Supabase:
1. Go to https://supabase.com/dashboard/project/mwdtotrdypexuqvnfdka/auth/url-configuration
2. Add your Vercel URL (e.g., `https://your-app.vercel.app`) to:
   - Site URL
   - Redirect URLs

### 6. Stripe Webhook (if using Stripe)
Update your Stripe webhook endpoint to point to your Vercel domain.

## Build Settings (Auto-detected by Vercel)
- Framework Preset: Vite
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`

## Troubleshooting

### Routes not working (404 errors)
The `vercel.json` file handles SPA routing. Make sure it's committed to your repo.

### Environment variables not working
- Ensure all `VITE_*` variables are set in Vercel dashboard
- Redeploy after adding environment variables

### Supabase connection issues
- Verify environment variables are correct
- Check that your Vercel domain is added to Supabase URL configuration

## Custom Domain
To add a custom domain:
1. Go to Project Settings → Domains in Vercel
2. Add your domain and follow DNS configuration steps
