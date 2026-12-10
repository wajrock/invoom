import {HttpErrorResponse, type HttpClient} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';

/** POSTs and returns the PDF; an API error becomes an Error carrying its message. */
export async function postPdf(http: HttpClient, url: string, body: unknown, lang: 'fr' | 'en'): Promise<Blob> {
    try {
        return await firstValueFrom(http.post(url, body, {params: {lang}, responseType: 'blob'}));
    } catch (err) {
        // With responseType 'blob', the JSON error body also arrives as a Blob
        if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
            const text = await err.error.text().catch(() => '');
            let message = `Erreur ${err.status}`;
            try {
                message = (JSON.parse(text) as {error?: string}).error ?? message;
            } catch {
                // Non-JSON body: keep the status message
            }
            throw new Error(message, {cause: err});
        }
        throw err;
    }
}
