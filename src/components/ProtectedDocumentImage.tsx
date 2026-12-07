import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { useEnterpriseAuth } from '../contexts/EnterpriseAuthContext.tsx';

export function ProtectedDocumentImage({
  contentUrl,
  alt,
  className = 'h-20 w-20 rounded-lg object-cover border border-slate-200',
}: {
  contentUrl: string;
  alt: string;
  className?: string;
}) {
  const { authFetchBlob } = useEnterpriseAuth();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    authFetchBlob(contentUrl)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          createdUrl = url;
          setObjectUrl(url);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [authFetchBlob, contentUrl]);

  if (failed) {
    return (
      <div className={`${className} bg-slate-100 flex items-center justify-center text-slate-400`}>
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }

  if (!objectUrl) {
    return <div className={`${className} bg-slate-100 animate-pulse`} />;
  }

  return <img src={objectUrl} alt={alt} className={className} />;
}
