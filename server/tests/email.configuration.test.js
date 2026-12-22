import { describe, it, expect, vi } from 'vitest';
import { emailConfiguration } from '../src/services/email/index.js';
import { createResendProvider } from '../src/services/email/resendProvider.js';
describe('email configuration and delivery contract', () => {
  it('requires both values and refuses a mock provider in production', () => {
    expect(emailConfiguration({NODE_ENV:'development'}).provider).toBe('mock');
    expect(emailConfiguration({NODE_ENV:'production'}).provider).toBe('unavailable');
    expect(emailConfiguration({NODE_ENV:'development',EMAIL_PROVIDER_API_KEY:'  '} ).provider).toBe('mock');
    expect(emailConfiguration({NODE_ENV:'development',EMAIL_PROVIDER_API_KEY:'test'}).provider).toBe('unavailable');
    expect(emailConfiguration({NODE_ENV:'production',EMAIL_PROVIDER_API_KEY:'test',EMAIL_FROM:'test@example.com'})).toEqual({provider:'resend',configured:true});
  });
  it('requires a provider acceptance ID and never claims delivery on failure', async () => {
    const send = vi.fn().mockResolvedValueOnce({data:{id:'fixture-id'},error:null}).mockResolvedValueOnce({data:null,error:{message:'rejected'}}).mockResolvedValueOnce({data:{},error:null});
    const provider = createResendProvider({apiKey:'fixture',fromAddress:'sender@example.com',transport:{emails:{send}}});
    const message={to:'recipient@example.com',subject:'Fixture',html:'<p>Test</p>'};
    expect(await provider.sendEmail(message)).toEqual({id:'fixture-id',provider:'resend'});
    await expect(provider.sendEmail(message)).rejects.toThrow('did not accept');
    await expect(provider.sendEmail(message)).rejects.toThrow('did not accept');
    expect(send).toHaveBeenCalledWith({...message,from:'sender@example.com',text:undefined});
  });
});
