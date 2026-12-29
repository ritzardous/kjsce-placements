type ShareRequest = { method?: string; url?: string };
type ShareResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: Buffer | string): void;
};

export default function handler(req: ShareRequest, res: ShareResponse): Promise<void>;
