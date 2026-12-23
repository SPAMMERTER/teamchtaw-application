import { api, type Page } from "./api-client";
import type { PollOption } from "@/types";
export interface PollResultsSummary { id:string; question:string; participantCount:number; responseCount:number; totalOptions:number; options:(PollOption & {voteCount:number})[] }
export interface PollVoter { id:string; createdAt:string; user:{id:string;firstName:string;lastName:string;profilePhotoId:string|null} }
export type PollVoterPage = Page<PollVoter> & { total:number;optionId:string };
export const pollResultsService = {
  summary:(id:string,signal?:AbortSignal)=>api.request<PollResultsSummary>(`/polls/${encodeURIComponent(id)}/results`,{signal}),
  voters:(id:string,optionId:string,search:string,cursor?:string,signal?:AbortSignal)=>{
    const query=new URLSearchParams({optionId,limit:"25",...(search?{search}:{}),...(cursor?{cursor}:{})});
    return api.request<PollVoterPage>(`/polls/${encodeURIComponent(id)}/results?${query}`,{signal});
  },
};
