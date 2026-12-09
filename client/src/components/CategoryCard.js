import { Plus } from "lucide-react"
import { useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button"
import { toast } from "react-toastify";
import { claimQuestion } from "../lib/api";
import { cn } from "@/lib/utils";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const CategoryCard = ({ name, categoryId, questions, needs, numPackets, onClaimed }) => {
  const { tournamentId } = useParams();
  const navigate = useNavigate();

  const claim = async (questionType) => {
    const answer = window.prompt(`Answer for the ${questionType} you are claiming:`);
    if (!answer?.trim()) return;
    try {
      await claimQuestion({ categoryId, tournamentId: Number(tournamentId), questionType, answer: answer.trim() });
      toast.success(`Claimed ${questionType}`);
      onClaimed?.();
    } catch (err) {
      toast.error(err.response?.data?.error ?? "Failed to claim");
    }
  };

  const tossups = questions.filter((question) => question.questionType === "tossup");
  const bonuses = questions.filter((question) => question.questionType === "bonus");
  const stripGroups = (text) => {
    let prev;
    do {
      prev = text;
      text = text.replace(/\([^()]*\)|\[[^\[\]]*\]/g, "");
    } while (text !== prev);
    return text;
  };
  const parseAnswer = (text = "") => {
    return stripGroups(text)
            .replace(/<\/?[a-z]+>/gi, "")
            .replace(/\*\*/g, "")
            .replace(/_/g, "")
            .replace(/\s+/g, " ")
            .trim()
  }
const isClaim = (question) => !question.tossup && !question.bonus;
const claimVariant = (question) => isClaim(question) ? "ghost" : "default";
const claimClass = (question) => isClaim(question) ? "text-muted-foreground opacity-50 hover:opacity-100" : "";

function getAnswer(question) {
  if (question.tossup) {
    return parseAnswer(question.tossup.answer);
  } else if (question.bonus) {
        return question.bonus.parts?.reduce((answerString, part, currentIndex) => {
          if (currentIndex < 2) {
            return answerString + parseAnswer(part.answer) + ' / ';
          } else {
            return answerString + parseAnswer(part.answer);
          }
    }, "")
  }
  if (question.claim) {
    return parseAnswer(question.claim.answer);
  }
  return "";
}
  

  return <Card className="p-4 gap-8">
    <CardHeader>
      <CardTitle><div className="flex w-full justify-between">
        <span>{name}</span><span>{`${questions.length} / ${needs * numPackets}`}</span></div></CardTitle>
    </CardHeader>
    <CardContent>
      <div className="flex flex-col w-full gap-4">
        <div className="group flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-2"><span>Tossups:</span>{tossups.map((tossup) => <Button key={tossup.id} variant={claimVariant(tossup)} className={cn("answer cursor-pointer", claimClass(tossup))} onClick={() => navigate(`/tournament/${tournamentId}/editor/${tossup.id}`)}>{getAnswer(tossup)}</Button>)}</div>
          <button type="button" onClick={() => claim("tossup")} className="flex cursor-pointer items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50 group-has-[.answer:hover]:!opacity-0 hover:!opacity-100 whitespace-nowrap">
            <Plus className="size-4" /> Claim tossup
          </button>
        </div>
        <div className="group flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-2"><span>Bonuses:</span>{bonuses.map((bonus) => <Button key={bonus.id} variant={claimVariant(bonus)} className={cn("answer cursor-pointer", claimClass(bonus))} onClick={() => navigate(`/tournament/${tournamentId}/editor/${bonus.id}`)}>{getAnswer(bonus)}</Button>)}</div>
          <button type="button" onClick={() => claim("bonus")} className="flex cursor-pointer items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50 group-has-[.answer:hover]:!opacity-0 hover:!opacity-100 whitespace-nowrap">
            <Plus className="size-4" /> Claim bonus
          </button>
        </div>
      </div>
      
    </CardContent>
  </Card>
}