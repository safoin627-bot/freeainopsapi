const DEFAULT_PROVIDERS = [
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    rpmLimit: 30,
    rpdLimit: 1000,
    priority: 1,
    notes: 'Ultra-fast LPU inference. Free tier: 30 RPM / 1,000 RPD.'
  },
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    rpmLimit: 15,
    rpdLimit: 1500,
    priority: 2,
    notes: 'OpenAI-compatible endpoint. Strong quality & 1M context.'
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    rpmLimit: 30,
    rpdLimit: 1000,
    priority: 3,
    notes: 'Extremely high throughput (~1M tokens/day free).'
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    rpmLimit: 30,
    rpdLimit: 1000,
    priority: 4,
    notes: 'Generous Experiment/Free tier quota.'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free)',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    rpmLimit: 20,
    rpdLimit: 50,
    priority: 5,
    notes: '20+ free models. 50 RPD free (1,000 RPD with $10 credit).'
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    baseUrl: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    rpmLimit: 20,
    rpdLimit: 500,
    priority: 6,
    notes: 'Fast open-weight inference (check trial credit status).'
  },
  {
    id: 'github',
    name: 'GitHub Models',
    baseUrl: 'https://models.inference.ai.azure.com',
    defaultModel: 'gpt-4o-mini',
    rpmLimit: 15,
    rpdLimit: 150,
    priority: 7,
    notes: 'Use a GitHub Personal Access Token (PAT) as the key.'
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    rpmLimit: 30,
    rpdLimit: 1000,
    priority: 8,
    notes: 'NVIDIA Developer Program free prototyping endpoints.'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1',
    defaultModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    rpmLimit: 60,
    rpdLimit: 1000,
    priority: 9,
    notes: '10,000 Neurons/day free. Set Account ID in dashboard.'
  },
  {
    id: 'cohere',
    name: 'Cohere (Compatibility API)',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    defaultModel: 'command-r-plus-08-2024',
    rpmLimit: 20,
    rpdLimit: 33,
    priority: 10,
    notes: 'Trial key: 20 RPM / ~1,000 calls per month (non-commercial).'
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Router',
    baseUrl: 'https://router.huggingface.co/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    rpmLimit: 20,
    rpdLimit: 200,
    priority: 11,
    notes: 'Use an HF Access Token with Inference Providers permission.'
  },
  {
    id: 'chutes',
    name: 'Chutes AI',
    baseUrl: 'https://llm.chutes.ai/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    rpmLimit: 20,
    rpdLimit: 500,
    priority: 12,
    notes: 'OpenAI-compatible community/free-tier OSS model router.'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    rpmLimit: 20,
    rpdLimit: 500,
    priority: 13,
    notes: 'Fast inference; supports starter free credits.'
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.com/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    rpmLimit: 30,
    rpdLimit: 1000,
    priority: 14,
    notes: 'Generous free open-source model endpoints.'
  }
];

module.exports = { DEFAULT_PROVIDERS };
